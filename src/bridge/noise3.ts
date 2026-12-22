/**
 * Smooth noise ready made, a block of it that repeats in every direction, for shaders to read: Jump Space's cloud
 * (jumpspace.ts) and the clouds over a landing (airsky.ts). Worked out in the shader itself, each reading cost
 * twenty-four sines; read from here it costs one look-up.
 */
import * as B from "@babylonjs/core";
import { mulberry32 } from "../shared/seeded";

/** Points along each side of the block, and how many bumps of noise lie along it. */
const SIDE = 64, CELLS = 8;
const made = new WeakMap<B.Scene, B.RawTexture3D>();

/** The scene's block of noise, made the first time it is asked for (about 40 ms). */
export function noiseBlock(scene: B.Scene): B.RawTexture3D {
  const had = made.get(scene);
  if (had) return had;
  const r = mulberry32(7), grad = Float32Array.from({ length: CELLS ** 3 * 3 }, () => r() * 2 - 1);
  const out = new Uint8Array(SIDE ** 3), per = SIDE / CELLS;
  const ease = Float32Array.from({ length: per }, (_, i) => { const f = i / per; return f * f * (3 - 2 * f); });
  for (let z = 0, o = 0; z < SIDE; z++) for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, o++) {
    const ix = Math.floor(x / per), iy = Math.floor(y / per), iz = Math.floor(z / per);
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const cx = k & 1, cy = (k >> 1) & 1, cz = k >> 2;
      const g = (((iz + cz) % CELLS) * CELLS * CELLS + ((iy + cy) % CELLS) * CELLS + ((ix + cx) % CELLS)) * 3;
      const wx = ease[x % per]!, wy = ease[y % per]!, wz = ease[z % per]!;
      const w = (cx ? wx : 1 - wx) * (cy ? wy : 1 - wy) * (cz ? wz : 1 - wz);
      sum += w * (grad[g]! * ((x % per) / per - cx) + grad[g + 1]! * ((y % per) / per - cy) + grad[g + 2]! * ((z % per) / per - cz));
    }
    out[o] = Math.max(0, Math.min(255, Math.round((sum * 0.5 + 0.5) * 255)));
  }
  const t = new B.RawTexture3D(out, SIDE, SIDE, SIDE, B.Engine.TEXTUREFORMAT_R, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  t.name = "noiseBlock";
  t.wrapU = t.wrapV = t.wrapR = B.Texture.WRAP_ADDRESSMODE;
  made.set(scene, t);
  return t;
}

/**
 * For a shader with a `noiseMap`: noise (about 0.5, from 0 to 1) and five octaves of it. The block slides sideways with
 * depth, so what passes by along z does not come round again.
 */
export const NOISE = `
precision highp sampler3D;
uniform sampler3D noiseMap;
float noise(vec3 p) {
  p.xy += p.z * vec2(0.1313, 0.0771);
  return texture(noiseMap, p * ${(1 / CELLS).toFixed(4)}).r;
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}`;
