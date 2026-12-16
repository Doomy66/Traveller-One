/**
 * Ambient shadowing for the bridge, worked out once instead of every frame. The room, its consoles and its chairs do
 * not move, so how shut-in each part of the room is can be measured when it is built: the room is cut into 10 cm
 * cells, each marked if any surface passes through it, and from every cell short rays are sent out all round to see
 * how many are stopped nearby. That goes to the graphics card as a small 3D picture, and every surface in the room
 * (and the crew, who are shaded by where they stand) darkens by what it reads there: one look-up a pixel, where the
 * screen-space pass (SSAO, picture.ts) costs several full-screen passes. Used when that pass is off: at Medium and Low
 * quality, and at High once it is given up to keep the frame rate (picture.ts, easeSteps).
 *
 * What it cannot do: the crew cast none of it (they move), and it is coarser than the screen-space pass.
 */
import * as B from "@babylonjs/core";
import { openCells, openFloor } from "./aorays";

/** A cell's side, metres; how far off a surface it is read (clear of the surface's own cell). */
const CELL = 0.1, OFF = 0.16;

const state = {
  texture: null as B.BaseTexture | null,
  min: new B.Vector3(), inv: new B.Vector3(1, 1, 1),
  /** How open an unshadowed flat surface reads (the reading is divided by it), how strong the shadowing is (0 off), and OFF. */
  k: new B.Vector3(1, 0, OFF),
  wanted: 0, baked: false,
};

class BakedAoPlugin extends B.MaterialPluginBase {
  constructor(material: B.Material) { super(material, "T1BakedAo", 210, undefined, true, true); }
  override getClassName(): string { return "T1BakedAoPlugin"; }
  override isCompatible(language: B.ShaderLanguage): boolean { return language === B.ShaderLanguage.GLSL; }
  override getSamplers(samplers: string[]): void { samplers.push("t1AoVolume"); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return {
      ubo: [{ name: "t1AoMin", size: 3, type: "vec3" }, { name: "t1AoInv", size: 3, type: "vec3" }, { name: "t1AoK", size: 3, type: "vec3" }],
      fragment: "uniform vec3 t1AoMin;\nuniform vec3 t1AoInv;\nuniform vec3 t1AoK;\n",
    };
  }
  override bindForSubMesh(ubo: B.UniformBuffer, scene: B.Scene): void {
    // Until the room is measured (and for anything drawn before it): a single open cell, and no shadowing.
    state.texture ??= new B.RawTexture3D(new Uint8Array([255, 255, 255, 255]), 1, 1, 1, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
    ubo.updateVector3("t1AoMin", state.min);
    ubo.updateVector3("t1AoInv", state.inv);
    ubo.updateVector3("t1AoK", state.k);
    ubo.setTexture("t1AoVolume", state.texture);
  }
  override getCustomCode(shaderType: string): { [point: string]: string } | null {
    if (shaderType !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: "uniform highp sampler3D t1AoVolume;",
      // Inside the measured room only: what is outside the windows is not in it.
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
        if (t1AoK.y > 0.0) {
          vec3 t1At = (vPositionW + normalW * t1AoK.z - t1AoMin) * t1AoInv;
          if (all(greaterThan(t1At, vec3(0.0))) && all(lessThan(t1At, vec3(1.0)))) {
            float t1Open = clamp((texture(t1AoVolume, t1At).r / t1AoK.x - 0.3) / 0.65, 0.0, 1.0);
            finalColor.rgb *= mix(1.0, t1Open, t1AoK.y);
          }
        }`,
    };
  }
}

/** Before any material is made: every PBR material made from now on can read the room's ambient shadowing. */
export function registerBakedAo(): void {
  B.RegisterMaterialPlugin("T1BakedAo", (material) => (material instanceof B.PBRMaterial ? new BakedAoPlugin(material) : null));
}

/** How strong the baked shadowing is, 0 for off (it shows once the room has been measured). */
export function setBakedAo(strength: number): void {
  state.wanted = strength;
  if (state.baked) state.k.y = strength;
}

/** Measure the room from these meshes (the ones that do not move), and hand it to the graphics card. */
export function bakeAo(scene: B.Scene, meshes: B.AbstractMesh[]): void {
  const t0 = performance.now();
  const lo = new B.Vector3(Infinity, Infinity, Infinity), hi = new B.Vector3(-Infinity, -Infinity, -Infinity);
  const solid = meshes.filter((m) => m.getTotalVertices() > 0 && m.isEnabled());
  for (const m of solid) {
    m.computeWorldMatrix(true);
    const box = m.getBoundingInfo().boundingBox;
    lo.minimizeInPlace(box.minimumWorld);
    hi.maximizeInPlace(box.maximumWorld);
  }
  if (!solid.length) return;
  // A margin round it, and no bigger than a large bridge: something far-flung in the list must not thin the cells out.
  const pad = CELL * 3, most = 28;
  const min = lo.subtractFromFloats(pad, pad, pad), size = hi.subtract(lo).addInPlaceFromFloats(pad * 2, pad * 2, pad * 2);
  for (const k of ["x", "y", "z"] as const) if (size[k] > most) { min[k] += (size[k] - most) / 2; size[k] = most; }
  const W = Math.ceil(size.x / CELL / 4) * 4, H = Math.ceil(size.y / CELL / 4) * 4, D = Math.ceil(size.z / CELL / 4) * 4;
  const cells = new Uint8Array(W * H * D);
  const mark = (x: number, y: number, z: number) => {
    const i = Math.floor((x - min.x) / CELL), j = Math.floor((y - min.y) / CELL), k = Math.floor((z - min.z) / CELL);
    if (i >= 0 && i < W && j >= 0 && j < H && k >= 0 && k < D) cells[i + W * (j + H * k)] = 1;
  };
  // Every triangle, marked at points across it no further apart than half a cell.
  const a = new B.Vector3(), b = new B.Vector3(), c = new B.Vector3();
  for (const m of solid) {
    const pos = m.getVerticesData(B.VertexBuffer.PositionKind), idx = m.getIndices();
    if (!pos || !idx) continue;
    const world = m.getWorldMatrix();
    const corner = (n: number, to: B.Vector3) => B.Vector3.TransformCoordinatesFromFloatsToRef(pos[n * 3]!, pos[n * 3 + 1]!, pos[n * 3 + 2]!, world, to);
    for (let t = 0; t + 2 < idx.length; t += 3) {
      corner(idx[t]!, a); corner(idx[t + 1]!, b); corner(idx[t + 2]!, c);
      const n = Math.max(1, Math.ceil(Math.max(B.Vector3.Distance(a, b), B.Vector3.Distance(b, c), B.Vector3.Distance(c, a)) / (CELL * 0.5)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v;
        mark(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v);
      }
    }
  }
  // The rays from every cell: a second or two of arithmetic, done off the main thread (here only if there is no worker).
  const show = (open: Uint8Array) => {
    state.k.x = openFloor();
    const old = state.texture;
    state.texture = new B.RawTexture3D(open, W, H, D, B.Constants.TEXTUREFORMAT_R, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
    state.texture.wrapU = state.texture.wrapV = state.texture.wrapR = B.Texture.CLAMP_ADDRESSMODE;
    old?.dispose();
    state.min.copyFrom(min);
    state.inv.set(1 / (W * CELL), 1 / (H * CELL), 1 / (D * CELL));
    state.baked = true;
    // Brought in over a second and a half, not all at once.
    const from = performance.now(), fade = scene.onBeforeRenderObservable.add(() => {
      const f = Math.min(1, (performance.now() - from) / 1500);
      state.k.y = state.wanted * f;
      if (f >= 1) scene.onBeforeRenderObservable.remove(fade);
    });
    if (import.meta.env.DEV) console.log(`[bridge] ambient shadowing measured: ${solid.length} meshes into ${W}x${H}x${D} cells in ${(performance.now() - t0).toFixed(0)} ms, an open floor reads ${state.k.x.toFixed(2)}`);
  };
  try {
    const wk = new Worker(new URL("./aovolume.worker.ts", import.meta.url), { type: "module" });
    wk.onmessage = (e: MessageEvent<{ open: ArrayBuffer }>) => { show(new Uint8Array(e.data.open)); wk.terminate(); };
    wk.onerror = () => { wk.terminate(); show(openCells(cells, W, H, D)); };
    wk.postMessage({ cells: cells.buffer.slice(0), w: W, h: H, d: D });
  } catch {
    show(openCells(cells, W, H, D));
  }
}
