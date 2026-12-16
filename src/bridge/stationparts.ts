import * as B from "@babylonjs/core";
import { mulberry32 } from "../shared/seeded";

/**
 * What the stations are made of (highport.ts, basestation.ts): hull plating and lit windows, the running lights, and
 * where a station hangs from the ship, docked or seen from afar.
 */

/** How far out a station seen from afar is drawn (inside the planet, which is further), scaled down to look its range. */
const FAR_RENDER = 3000;

/** Hull plating: panels in slightly different shades of a base colour, with seams. */
export function platingTexture(scene: B.Scene, base: [number, number, number], seed: number): B.DynamicTexture {
  const size = 512;
  const tex = new B.DynamicTexture("hullPlating", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(seed);
  ctx.fillStyle = `rgb(${base.map((v) => Math.round(v * 0.75)).join(",")})`;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; ) {
      const w = 32 * (1 + Math.floor(rnd() * 3));
      const k = 0.85 + rnd() * 0.3;
      ctx.fillStyle = `rgb(${base.map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
      ctx.fillRect(x + 1, y + 1, w - 2, 30);
      x += w;
    }
  }
  tex.wrapU = tex.wrapV = B.Texture.WRAP_ADDRESSMODE;
  tex.update();
  return tex;
}

/** Rows of lit windows in a band round the middle of the texture (v 0.4 to 0.6), for the emissive layer. */
export function windowTexture(scene: B.Scene, seed: number, lit: number, warmth: number): B.DynamicTexture {
  const w = 2048, h = 128;
  const tex = new B.DynamicTexture("hullWindows", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rnd = mulberry32(seed);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  for (const row of [52, 60, 68, 76]) {
    for (let x = 0; x < w; x += 6) {
      if (rnd() > lit) continue;
      const warm = rnd() < warmth;
      ctx.fillStyle = warm ? `rgba(255,${200 + Math.floor(rnd() * 40)},150,1)` : "rgba(170,210,255,1)";
      ctx.fillRect(x, row, 3, 3);
    }
  }
  tex.update();
  return tex;
}

/** The window material: lit rows added over the hull beneath. */
export function windowGlass(name: string, scene: B.Scene): B.StandardMaterial {
  const glass = new B.StandardMaterial(name, scene);
  glass.emissiveColor = B.Color3.Black();
  glass.diffuseColor = B.Color3.Black();
  glass.specularColor = B.Color3.Black();
  // Black to every light, so none is worked out for it: the windows are their own light.
  glass.disableLighting = true;
  // Added over the hull beneath, so between the windows the hull shows (opaque, the layer hid it in black).
  glass.alpha = 0.999;
  glass.alphaMode = B.Constants.ALPHA_ADD;
  return glass;
}

/** A lamp's material, dark until it is lit (runningLights). */
export function navLight(name: string, scene: B.Scene): B.StandardMaterial {
  const m = new B.StandardMaterial(name, scene);
  m.emissiveColor = B.Color3.Black();
  m.disableLighting = true;
  return m;
}

/** The parts of a station as it is built: `part` takes one in, `lit` one with a band of lit windows round it (a slightly larger copy in the window material). */
export function stationParts(hull: B.Material, glass: B.Material) {
  const parts: B.Mesh[] = [];
  const part = <T extends B.Mesh>(m: T, mat: B.Material): T => { m.material = mat; m.isPickable = false; parts.push(m); return m; };
  const lit = (make: (grow: number) => B.Mesh, mat: B.Material = hull) => { part(make(0), mat); part(make(0.6), glass); };
  return { parts, part, lit };
}

/** Whether a lamp of this period (seconds) and share of it lit is on now. */
type Blink = (period: number, duty: number, phase?: number) => boolean;

/** The lamps every station shows: red to port and green to starboard, turn about, and a strobe. `also`: its own besides. */
export function runningLights(scene: B.Scene, root: B.TransformNode, l: { port: B.StandardMaterial; starboard: B.StandardMaterial; strobe: B.StandardMaterial }, also?: (on: Blink) => void): void {
  const startedAt = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    if (!root.isEnabled()) return;
    const t = (performance.now() - startedAt) / 1000;
    const on: Blink = (period, duty, phase = 0) => ((t + phase) % period) / period < duty;
    also?.(on);
    l.port.emissiveColor.set(on(2, 0.5) ? 0.8 : 0.15, 0.06, 0.04);
    l.starboard.emissiveColor.set(0.06, on(2, 0.5, 1) ? 0.8 : 0.15, 0.16);
    // A short, soft strobe: bright enough to catch the eye, not to flash the bridge.
    const s = on(2.4, 0.05) ? 0.9 : 0.05;
    l.strobe.emissiveColor.set(s, s, s);
  });
}

/**
 * Where a station hangs. Docked: off the port bow, a little above, about 1.5 km out, and further for a big one so it
 * fits the window. Seen from afar: on the bearing given, scaled to its range (`farMetres`, when none is said). Made once
 * the station's own tilt is set.
 */
export function mooring(root: B.TransformNode, farMetres: number) {
  const home = new B.Vector3(-950, 160, 1250), yaw = root.rotation.y;
  let docked = home.clone(), angle = 0, far: { dir: B.Vector3; metres: number } | null = null;
  const place = () => {
    const at = far ? far.dir.normalizeToNew().scale(FAR_RENDER) : docked;
    root.position.copyFrom(B.Vector3.TransformCoordinates(at, B.Matrix.RotationY(angle)));
    root.scaling.setAll(far ? FAR_RENDER / far.metres : 1);
    root.rotation.y = yaw + angle;
  };
  return {
    /** Far enough out for a station reaching this many metres from its middle. */
    clearOf(span: number) { docked = home.scale(Math.max(1, span / 420)); place(); },
    setAngle(theta: number) { angle = theta; place(); },
    setFar(dir: B.Vector3 | null, metres = farMetres) { far = dir ? { dir, metres } : null; place(); },
  };
}
