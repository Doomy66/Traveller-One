import * as B from "@babylonjs/core";
import { mergeByMaterial } from "./merge";

/**
 * A highport, built in code: a central spindle, a habitat ring (still, not
 * turning), spokes, a docking hub, solar panels, lit windows and blinking
 * navigation lights. Seen from the bridge while the ship is docked, so it
 * sits close by off the port bow. One metre to the unit.
 */
export interface Highport {
  root: B.TransformNode;
  setVisible(on: boolean): void;
  /** Swing the station round the ship, as the ship turns away from it or towards it. */
  setAngle(radians: number): void;
}

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hull plating: panels in slightly different greys, with seams. */
function platingTexture(scene: B.Scene): B.DynamicTexture {
  const size = 512;
  const tex = new B.DynamicTexture("hullPlating", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(4242);
  ctx.fillStyle = "#7d838c";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; ) {
      const w = 32 * (1 + Math.floor(rnd() * 3));
      const g = 105 + Math.floor(rnd() * 45);
      ctx.fillStyle = `rgb(${g},${g + 3},${g + 9})`;
      ctx.fillRect(x + 1, y + 1, w - 2, 30);
      x += w;
    }
  }
  tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
  tex.update();
  return tex;
}

/** Rows of lit windows round the ring, for the emissive layer. */
function windowTexture(scene: B.Scene): B.DynamicTexture {
  const w = 2048, h = 128;
  const tex = new B.DynamicTexture("hullWindows", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(911);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  // The torus's v runs round the tube; the outer face is near v = 0.5.
  for (const row of [52, 60, 68, 76]) {
    for (let x = 0; x < w; x += 6) {
      if (rnd() < 0.42) continue;
      const warm = rnd() < 0.7;
      ctx.fillStyle = warm ? `rgba(255,${200 + Math.floor(rnd() * 40)},150,1)` : "rgba(170,210,255,1)";
      ctx.fillRect(x, row, 3, 3);
    }
  }
  tex.update();
  return tex;
}

export function buildHighport(scene: B.Scene): Highport {
  // Built about the origin, merged, and only then put in its place (at the end).
  const root = new B.TransformNode("highport", scene);

  const plating = platingTexture(scene);
  const hull = new B.PBRMaterial("hpHull", scene);
  hull.albedoTexture = plating;
  hull.metallic = 0.75;
  hull.roughness = 0.45;
  hull.environmentIntensity = 0.35;
  hull.directIntensity = 0.55;

  const dark = new B.PBRMaterial("hpDark", scene);
  dark.albedoColor = new B.Color3(0.08, 0.085, 0.1);
  dark.metallic = 0.6;
  dark.roughness = 0.5;
  dark.directIntensity = 0.6;

  const solar = new B.PBRMaterial("hpSolar", scene);
  solar.albedoColor = new B.Color3(0.04, 0.07, 0.16);
  solar.metallic = 0.3;
  solar.roughness = 0.25;
  solar.directIntensity = 0.7;

  const glass = new B.StandardMaterial("hpWindows", scene);
  const windows = windowTexture(scene);
  windows.level = 2.2;
  glass.emissiveTexture = windows;
  glass.emissiveColor = B.Color3.Black();
  glass.diffuseColor = B.Color3.Black();
  glass.specularColor = B.Color3.Black();
  // Black to every light, so none is worked out for it: the windows are their own light.
  glass.disableLighting = true;

  const parts: B.Mesh[] = [];
  const part = <T extends B.Mesh>(m: T, mat: B.Material, parent: B.TransformNode = root): T => {
    m.material = mat;
    m.parent = parent;
    m.isPickable = false;
    parts.push(m);
    return m;
  };

  // The spindle, along the station's axis (local y).
  part(B.MeshBuilder.CreateCylinder("hpSpindle", { diameter: 70, height: 760, tessellation: 32 }, scene), hull);
  for (const y of [-300, 300]) {
    const cap = part(B.MeshBuilder.CreateCylinder("hpCap", { diameterTop: y > 0 ? 40 : 110, diameterBottom: y > 0 ? 110 : 40, height: 90, tessellation: 32 }, scene), hull);
    cap.position.y = y + (y > 0 ? 45 : -45);
  }
  // A docking hub at one end, with a lit mouth.
  const hub = part(B.MeshBuilder.CreateCylinder("hpHub", { diameter: 160, height: 70, tessellation: 40 }, scene), dark);
  hub.position.y = -420;
  const mouth = part(B.MeshBuilder.CreateDisc("hpMouth", { radius: 55, tessellation: 40 }, scene), glass);
  mouth.position.y = -456;
  mouth.rotation.x = Math.PI / 2;

  // The habitat ring and its spokes, on their own node.
  const spin = new B.TransformNode("hpSpin", scene);
  spin.parent = root;
  const ring = part(B.MeshBuilder.CreateTorus("hpRing", { diameter: 820, thickness: 64, tessellation: 128 }, scene), hull, spin);
  ring.receiveShadows = false;
  const lights = part(B.MeshBuilder.CreateTorus("hpRingLights", { diameter: 820, thickness: 64.6, tessellation: 128 }, scene), glass, spin);
  lights.rotation.y = 0.001;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = part(B.MeshBuilder.CreateCylinder("hpSpoke", { diameter: 16, height: 380, tessellation: 12 }, scene), dark, spin);
    spoke.rotation.z = Math.PI / 2;
    spoke.rotation.y = a;
    spoke.position.set(Math.cos(a) * 205, 0, -Math.sin(a) * 205);
  }

  // Solar wings off the far end of the spindle.
  for (const side of [-1, 1]) {
    const boom = part(B.MeshBuilder.CreateBox("hpBoom", { width: 520, height: 8, depth: 8 }, scene), dark);
    boom.position.set(side * 300, 240, 0);
    for (let k = 0; k < 3; k++) {
      const panel = part(B.MeshBuilder.CreateBox("hpPanel", { width: 140, height: 2, depth: 110 }, scene), solar);
      panel.position.set(side * (130 + k * 150), 240, 0);
    }
  }

  // Navigation lights: red to port, green to starboard, a white strobe on the hub.
  const navLight = (colour: B.Color3, x: number, y: number, z: number, parent: B.TransformNode = root) => {
    const m = new B.StandardMaterial("hpNav", scene);
    m.emissiveColor = colour;
    m.disableLighting = true;
    const s = part(B.MeshBuilder.CreateSphere("hpNavLight", { diameter: 9, segments: 8 }, scene), m, parent);
    s.position.set(x, y, z);
    return m;
  };
  const red = navLight(new B.Color3(1, 0.15, 0.1), -410, 0, 0, spin);
  const green = navLight(new B.Color3(0.15, 1, 0.3), 410, 0, 0, spin);
  const strobe = navLight(new B.Color3(1, 1, 1), 0, -460, 0);

  const startedAt = performance.now();
  const tick = scene.onBeforeRenderObservable.add(() => {
    const t = (performance.now() - startedAt) / 1000;
    // The ring stands still: gravity plates, not spin (and one thing fewer moving in the view).
    const on = (period: number, duty: number, phase = 0) => ((t + phase) % period) / period < duty;
    red.emissiveColor.set(on(2, 0.5) ? 0.8 : 0.15, 0.06, 0.04);
    green.emissiveColor.set(0.06, on(2, 0.5, 1) ? 0.8 : 0.15, 0.16);
    // A short, soft strobe: bright enough to catch the eye, not to flash the bridge.
    const s = on(2.4, 0.05) ? 0.9 : 0.05;
    strobe.emissiveColor.set(s, s, s);
  });

  // One mesh per material (merge.ts): the hull, the dark parts, the solar panels, the lit windows,
  // and the three navigation lights each their own (they blink apart). Seven in place of twenty-four.
  const names = new Map<B.Material, string>([[hull, "hpHull"], [dark, "hpDark"], [solar, "hpSolar"], [glass, "hpLit"]]);
  for (const m of mergeByMaterial(parts, (first) => names.get(first.material!) ?? first.name)) m.parent = root;
  // Off the port bow, a little above, about 1.5 km out; tilted so the ring is seen at an angle.
  root.position.set(-950, 160, 1250);
  root.rotation.set(0.55, 0.6, 0.25);
  root.setEnabled(false);
  const home = root.position.clone(), homeYaw = root.rotation.y;
  return {
    root,
    setVisible(on) { root.setEnabled(on); },
    setAngle(theta) {
      root.position.copyFrom(B.Vector3.TransformCoordinates(home, B.Matrix.RotationY(theta)));
      root.rotation.y = homeYaw + theta;
    },
  };
  void tick;
}
