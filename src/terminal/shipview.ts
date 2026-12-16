import * as B from "@babylonjs/core";
import { ShipModels, lengthFor, modelOfDesign, type Model, type ShipBody } from "../bridge/shipmodels";
import { SHIP } from "../shared/ship";

/**
 * Our own ship's hull in Admin's Accounts panel (the user's, 13 December 2026), when her design has a model of its own
 * (bridge/shipmodels.ts; not a stand-in from the Quaternius pack): lit as on the bridge (a key light, a fill and the
 * hangar's reflections), first seen three-quarters from ahead and above. Drag to turn her, the wheel to come in or
 * stand off, a double-click to go back to the first view. One canvas and engine for the session, kept between visits
 * to the panel; frames are drawn only while she is being turned or zoomed (and as the turn eases off), so nothing
 * runs while she sits there, and nothing is read back off the GPU.
 */

/** Stand-ins for designs with no model of their own: not shown as our ship. */
const STAND_INS: ReadonlySet<Model> = new Set(["Spitfire", "Striker"]);
/** The first view: from ahead and to port, a little above. */
const ALPHA = Math.PI / 2 + 0.75, BETA = 1.05;

interface View {
  box: HTMLDivElement;
  canvas: HTMLCanvasElement;
  engine: B.Engine;
  scene: B.Scene;
  cam: B.ArcRotateCamera;
  models: ShipModels;
  key: string;
  body: ShipBody | null;
  home: number;
  running: boolean;
}
let view: View | null = null;

function setUp(): View {
  const box = document.createElement("div");
  box.className = "shipview";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("touch-action", "none");
  const hint = document.createElement("p");
  hint.className = "note";
  hint.textContent = "Drag to turn her, the wheel to zoom, a double-click to go back.";
  box.append(canvas, hint);
  const engine = new B.Engine(canvas, true, { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: false, stencil: false }, true);
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(0, 0, 0, 0);
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.0;
  scene.environmentTexture = new B.HDRCubeTexture("assets/hdri/hangar_interior_1k.hdr", scene, 128, false, true, false, true);
  scene.environmentIntensity = 0.55;
  const key = new B.DirectionalLight("key", new B.Vector3(0.45, -0.75, -0.5), scene);
  key.intensity = 2.8;
  key.diffuse = new B.Color3(1, 0.97, 0.92);
  const rim = new B.DirectionalLight("rim", new B.Vector3(-0.6, 0.15, 0.8), scene);
  rim.intensity = 1.2;
  rim.diffuse = new B.Color3(0.65, 0.78, 1);
  const sky = new B.HemisphericLight("sky", new B.Vector3(0, 1, 0), scene);
  sky.intensity = 0.35;
  sky.groundColor = new B.Color3(0.12, 0.13, 0.17);
  const cam = new B.ArcRotateCamera("cam", ALPHA, BETA, 10, B.Vector3.Zero(), scene);
  cam.fov = 0.55;
  cam.panningSensibility = 0;
  cam.angularSensibilityX = cam.angularSensibilityY = 400;
  cam.inertia = 0.85;
  cam.lowerBetaLimit = 0.08;
  cam.upperBetaLimit = Math.PI - 0.08;
  cam.attachControl(canvas, false);
  const v: View = { box, canvas, engine, scene, cam, models: new ShipModels(scene), key: "", body: null, home: 10, running: false };
  view = v;
  // Frames only while she moves: started by a drag or the wheel, stopped once the camera has come to rest.
  for (const ev of ["pointerdown", "wheel"]) canvas.addEventListener(ev, () => run(v), { passive: true });
  canvas.addEventListener("dblclick", () => { cam.alpha = ALPHA; cam.beta = BETA; cam.radius = v.home; run(v); });
  if (import.meta.env.DEV) (window as unknown as { __shipview: unknown }).__shipview = v;
  return v;
}

/** Fit the drawing buffer to the canvas as it is laid out now. */
function fit(v: View): void {
  const w = Math.round(v.canvas.clientWidth * devicePixelRatio), h = Math.round(v.canvas.clientHeight * devicePixelRatio);
  if (w > 0 && h > 0 && (v.canvas.width !== w || v.canvas.height !== h)) v.engine.resize();
}

/** One frame, as she is now (once the canvas is on the page). */
function draw(): void {
  const v = view;
  if (!v || !v.canvas.isConnected || v.running) return;
  fit(v);
  v.scene.render();
}

/** Draw every frame until the camera has been still for a moment (and no button is held). */
function run(v: View): void {
  if (v.running) return;
  v.running = true;
  fit(v);
  let still = 0, last = "";
  v.engine.runRenderLoop(() => {
    v.scene.render();
    const now = `${v.cam.alpha.toFixed(4)}|${v.cam.beta.toFixed(4)}|${v.cam.radius.toFixed(3)}`;
    still = now === last ? still + 1 : 0;
    last = now;
    if (still > 20 || !v.canvas.isConnected) { v.engine.stopRenderLoop(); v.running = false; }
  });
}

/** Her whole hull in view: her middle in the centre, far enough off for her to fill most of the frame. */
function frame(v: View, body: ShipBody): void {
  const s = body.size;
  v.cam.target = new B.Vector3(0, s.y / 2, 0);
  const across = Math.hypot(s.x, s.y, s.z) / 2;
  v.home = (across * 0.78) / Math.sin(v.cam.fov / 2);
  v.cam.alpha = ALPHA;
  v.cam.beta = BETA;
  v.cam.radius = v.home;
  v.cam.lowerRadiusLimit = across * 0.9;
  v.cam.upperRadiusLimit = v.home * 3;
  v.cam.wheelDeltaPercentage = 0.01;
  v.cam.minZ = across / 50;
  v.cam.maxZ = v.home * 8;
}

/** The view with her in it, to put in the panel; null if her design has no model of its own. */
export function shipView(type: string, tons: number): HTMLElement | null {
  const model = modelOfDesign(type);
  if (!model || STAND_INS.has(model)) return null;
  const v = view ?? setUp(), key = `${model}|${tons}`;
  if (v.key !== key) {
    v.key = key;
    v.body?.dispose();
    v.body = null;
    void v.models.make(model, lengthFor(tons), "own").then(async (body) => {
      if (v.key !== key) { body.dispose(); return; }
      v.body = body;
      frame(v, body);
      await v.scene.whenReadyAsync();
      draw();
    }).catch(() => v.box.remove());
  }
  // Drawn again once it is in the page: put back after the panel was redrawn, or laid out at another size.
  requestAnimationFrame(draw);
  return v.box;
}

// ---- The other stations: enough to show the layout ------------------------

/** Our ship herself, where her design has a model of its own (shipview.ts): a heading and the view, for a side panel. */
export function hullNodes(): HTMLElement[] {
  const hull = shipView(SHIP.type, SHIP.tons);
  if (!hull) return [];
  const h = document.createElement("h3");
  h.textContent = `${SHIP.name}: ${SHIP.type}, ${SHIP.tons.toLocaleString()} tons`;
  return [h, hull];
}
