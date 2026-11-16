import * as B from "@babylonjs/core";
import type { StationId } from "../shared/stations";
import { SCREENS } from "./screens";
import type { Indicator } from "../shared/game";

/** A crew position: a console section with a live screen and a chair. Clicking it opens its terminal. */
export interface Console {
  id: StationId;
  root: B.TransformNode;
  meshes: B.Mesh[];
  /** The middle of the screen, world; the view turns to it when the station opens. */
  focus: B.Vector3;
  /** The LED bar up the console's outer edge, and what it last showed. */
  led: B.DynamicTexture;
  indicator: Indicator | null;
}

const LED_SEGMENTS = 20;

/**
 * The bar's colour for a level: green when full, through yellow and amber,
 * to red when very low. The same scale on every console.
 */
export function levelColour(value: number): string {
  const v = Math.max(0, Math.min(1, value));
  // Red below 15%, green from 90%, the hue sliding between.
  const hue = 120 * Math.max(0, Math.min(1, (v - 0.15) / 0.75));
  return `hsl(${hue.toFixed(0)}, 100%, ${v < 0.15 ? 55 : 50}%)`;
}

/** Light the console's LED bar from the bottom up: one segment per 5%. */
export function showIndicator(c: Console, ind: Indicator): void {
  c.indicator = ind;
  const ctx = c.led.getContext() as unknown as CanvasRenderingContext2D;
  const { width: w, height: h } = c.led.getSize();
  const lit = Math.round(Math.max(0, Math.min(1, ind.value)) * LED_SEGMENTS);
  const colour = levelColour(ind.value);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const gap = 6, seg = (h - gap * (LED_SEGMENTS + 1)) / LED_SEGMENTS;
  ctx.fillStyle = colour;
  for (let i = 0; i < LED_SEGMENTS; i++) {
    ctx.globalAlpha = i < lit ? 1 : 0.1;
    ctx.fillRect(5, h - gap - seg - i * (seg + gap), w - 10, seg);
  }
  ctx.globalAlpha = 1;
  c.led.update();
}

interface ConsoleSpec {
  id: StationId;
  /** Floor position of the console's centre, world metres. */
  x: number;
  z: number;
  /** Direction the screen faces (towards the operator), world. */
  faceX: number;
  faceZ: number;
  width: number;
  /** Which end carries the LED bar, in the console's frame: -1 the operator's left, 1 their right. The outer end, which the chair doesn't hide. */
  ledSide: -1 | 1;
}

const R = Math.SQRT1_2;

/**
 * Three desks hugging the canopy, five positions:
 * forward, Piloting and Astrogation side by side; on the port chamfer, Comms
 * and Engineering; on the starboard chamfer, Gunnery and the Ship's office.
 */
const SPECS: ConsoleSpec[] = [
  { id: "piloting", x: 2.42, z: 3.95, faceX: 0, faceZ: -1, width: 1.56, ledSide: -1 },
  { id: "astrogation", x: 3.98, z: 3.95, faceX: 0, faceZ: -1, width: 1.56, ledSide: 1 },
  { id: "comms", x: -0.66, z: 3.0, faceX: R, faceZ: -R, width: 1.12, ledSide: -1 },
  { id: "engineering", x: 0.13, z: 3.79, faceX: R, faceZ: -R, width: 1.12, ledSide: -1 },
  // The starboard desk seats two, like the port one: Gunnery forward, the Ship's office aft.
  { id: "gunnery", x: 6.23, z: 3.83, faceX: -R, faceZ: -R, width: 1.12, ledSide: 1 },
  { id: "office", x: 7.03, z: 3.03, faceX: -R, faceZ: -R, width: 1.12, ledSide: 1 },
];

export function buildConsoles(scene: B.Scene): Console[] {
  const body = new B.PBRMaterial("consoleBody", scene);
  body.albedoColor = new B.Color3(0.06, 0.065, 0.075);
  body.metallic = 0.7;
  body.roughness = 0.42;

  const trim = new B.PBRMaterial("consoleTrim", scene);
  trim.albedoColor = new B.Color3(0.55, 0.56, 0.58);
  trim.metallic = 0.9;
  trim.roughness = 0.3;

  const consoles = SPECS.map((s) => buildConsole(scene, s, body, trim));
  const chair = makeChair(scene, body);
  for (const s of SPECS) {
    const c = chair.createInstance(`chair-${s.id}`);
    c.position.set(s.x + s.faceX * 0.82, 0, s.z + s.faceZ * 0.82);
    c.rotation.y = Math.atan2(-s.faceX, -s.faceZ);
  }
  // The captain's chair, where the view is from.
  const captain = chair.createInstance("chair-captain");
  captain.position.set(3.2, 0, -1.0);
  chairs.push(chair);

  // Redraw the screens about ten times a second; cheap, and they read as live.
  let acc = 0;
  const start = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    acc += scene.getEngine().getDeltaTime();
    if (acc < 100) return;
    acc = 0;
    const t = (performance.now() - start) / 1000;
    for (const c of consoles) {
      const tex = c.root.metadata.screen as B.DynamicTexture;
      const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
      const { width, height } = tex.getSize();
      SCREENS[c.id]?.(ctx, width, height, t);
      tex.update();
    }
  });
  return consoles;
}

function buildConsole(scene: B.Scene, s: ConsoleSpec, body: B.Material, trim: B.Material): Console {
  const root = new B.TransformNode(`console-${s.id}`, scene);
  root.position.set(s.x, 0, s.z);
  // Local -z is the operator's side; turn it to face (faceX, faceZ).
  root.rotation.y = Math.atan2(-s.faceX, -s.faceZ);

  const w = s.width;
  const meshes: B.Mesh[] = [];
  const add = (m: B.Mesh, mat: B.Material) => {
    m.parent = root;
    m.material = mat;
    m.receiveShadows = true;
    m.metadata = { station: s.id };
    meshes.push(m);
    return m;
  };

  // Pedestal, recessed at the operator's knees.
  const base = add(B.MeshBuilder.CreateBox("base", { width: w, height: 0.66, depth: 0.42 }, scene), body);
  base.position.set(0, 0.33, 0.12);
  const plinth = add(B.MeshBuilder.CreateBox("plinth", { width: w + 0.06, height: 0.06, depth: 0.6 }, scene), trim);
  plinth.position.set(0, 0.03, 0.06);

  // Sloped desk top, raised at the back.
  const desk = new B.TransformNode("desk", scene);
  desk.parent = root;
  desk.position.set(0, 0.8, 0.02);
  desk.rotation.x = -0.32;
  const top = add(B.MeshBuilder.CreateBox("top", { width: w + 0.04, height: 0.06, depth: 0.66 }, scene), body);
  top.parent = desk;
  const lip = add(B.MeshBuilder.CreateBox("lip", { width: w + 0.06, height: 0.07, depth: 0.04 }, scene), trim);
  lip.parent = desk;
  lip.position.set(0, 0.005, -0.34);

  // The screen: a plane lying on the desk, facing up and towards the operator.
  const texW = 1024, texH = 512;
  const tex = new B.DynamicTexture(`screen-${s.id}`, { width: texW, height: texH }, scene, true);
  const screenMat = new B.PBRMaterial(`screenMat-${s.id}`, scene);
  screenMat.albedoColor = B.Color3.Black();
  screenMat.emissiveTexture = tex;
  screenMat.emissiveColor = B.Color3.White();
  screenMat.emissiveIntensity = 1.6;
  screenMat.metallic = 0;
  screenMat.roughness = 0.15;
  const sw = w * 0.86, sh = Math.min(0.5, sw / 2);
  const screen = add(B.MeshBuilder.CreatePlane("screen", { width: sw, height: sh }, scene), screenMat);
  screen.parent = desk;
  screen.position.set(0, 0.032, 0.02);
  screen.rotation.x = Math.PI / 2;

  // The LED bar runs up the outer edge of the pedestal, round the corner onto
  // the console's end, where the chair in front of it doesn't hide it.
  const led = new B.DynamicTexture(`led-${s.id}`, { width: 32, height: 512 }, scene, true);
  const ledMat = new B.StandardMaterial(`ledMat-${s.id}`, scene);
  led.level = 1.5; // bright enough to glow, not so bright the colour burns out to white
  // Dark until the ship's state arrives (and so the scene can count it ready).
  const lctx = led.getContext() as unknown as CanvasRenderingContext2D;
  lctx.fillStyle = "#000";
  lctx.fillRect(0, 0, 32, 512);
  led.update();
  ledMat.emissiveTexture = led;
  ledMat.emissiveColor = B.Color3.Black();
  ledMat.disableLighting = true;
  const edge = s.ledSide * (w / 2);
  const front = add(B.MeshBuilder.CreatePlane("led", { width: 0.06, height: 0.56 }, scene), ledMat);
  front.position.set(edge - s.ledSide * 0.05, 0.35, -0.095);
  const end = add(B.MeshBuilder.CreatePlane("led", { width: 0.06, height: 0.56 }, scene), ledMat);
  end.position.set(edge + s.ledSide * 0.005, 0.35, -0.04);
  end.rotation.y = -s.ledSide * Math.PI / 2;

  root.metadata = { screen: tex };
  root.computeWorldMatrix(true);
  desk.computeWorldMatrix(true);
  screen.computeWorldMatrix(true);
  return { id: s.id, root, meshes, focus: screen.getAbsolutePosition().clone(), led, indicator: null };
}

/** Every chair source mesh, for shadows. */
export const chairs: B.Mesh[] = [];

/** An empty crew chair on a pedestal, built once and instanced. The sitter faces +z. */
function makeChair(scene: B.Scene, metalMat: B.Material): B.Mesh {
  const pad = new B.PBRMaterial("chairPad", scene);
  pad.albedoColor = new B.Color3(0.03, 0.032, 0.038);
  pad.metallic = 0;
  pad.roughness = 0.7;

  const parts: B.Mesh[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: B.Material, tilt = 0) => {
    const m = B.MeshBuilder.CreateBox("chairPart", { width: w, height: h, depth: d }, scene);
    m.position.set(x, y, z);
    m.rotation.x = tilt;
    m.material = mat;
    parts.push(m);
  };
  const cyl = (r: number, h: number, y: number, mat: B.Material) => {
    const m = B.MeshBuilder.CreateCylinder("chairPart", { diameter: r * 2, height: h, tessellation: 24 }, scene);
    m.position.y = y;
    m.material = mat;
    parts.push(m);
  };
  // In chair space the sitter faces +z (towards the desk once rotated).
  cyl(0.27, 0.04, 0.02, metalMat);
  cyl(0.055, 0.36, 0.22, metalMat);
  box(0.4, 0.05, 0.4, 0, 0.41, 0, metalMat);
  box(0.54, 0.09, 0.52, 0, 0.48, 0.02, pad);
  box(0.52, 0.66, 0.1, 0, 0.88, -0.27, pad, -0.16);
  box(0.3, 0.17, 0.09, 0, 1.31, -0.34, pad, -0.16);
  for (const x of [-0.3, 0.3]) {
    box(0.06, 0.05, 0.36, x, 0.7, 0.0, pad);
    box(0.035, 0.2, 0.035, x, 0.6, -0.12, metalMat);
  }
  const chair = B.Mesh.MergeMeshes(parts, true, true, undefined, false, true)!;
  chair.name = "chair";
  chair.receiveShadows = true;
  return chair;
}
